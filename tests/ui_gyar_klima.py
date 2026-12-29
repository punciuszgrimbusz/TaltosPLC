# A szoba klímája a gyakorlófalon: XY-MD02 az RS485-buszon, olajradiátor, párásító és szellőztető, a szabályozó programot a Studio szimulátora futtatja.
# Futtatás: node tools/build.js && (cd factory && npm run build) && python3 tests/ui_gyar_klima.py [kimeneti_mappa]
import sys, os, shutil, tempfile, threading, functools, http.server
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
dist = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist'))
site = tempfile.mkdtemp(); os.makedirs(site + '/gyar')
shutil.copy(dist + '/TaltosPLC.html', site + '/index.html'); shutil.copy(dist + '/TaltosGyar.html', site + '/gyar/index.html')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=site)); threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_port}/'
errors = []
def check(c, m):
    print(('  ok  ' if c else ' HIBA ') + m)
    if not c: errors.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    cx = b.new_context(viewport={'width': 1500, 'height': 900}, device_scale_factor=2 if '--2x' in sys.argv else 1)
    def watch(pg):
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'favicon' not in m.text and '404' not in m.text else None); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    st = watch(cx.new_page()); st.goto(base); st.wait_for_function('window.TaltosStudio')
    gy = watch(cx.new_page()); gy.goto(base + 'gyar/#gyakorlofal'); gy.wait_for_function("window.TaltosGyar && TaltosGyar.A.world === 'fal' && TaltosGyar.fal.sim", timeout=60000)
    gy.click('#ex-btn'); gy.click('[data-ex="klima"]'); gy.wait_for_function("TaltosGyar.fal.doc.items.some((i) => i.type === 'xymd02')")
    gy.evaluate("window.F = TaltosGyar.fal; F.mouse = true; F.setMode('studio'); F.sel = null; F.touched(); window.elem = (n) => F.doc.items.find((i) => i.name === n)")
    # a jelenet projektje a Studióba, letöltés a szimulátorba
    gy.click('[data-tab="plc"]'); gy.wait_for_selector('#st-project'); gy.click('#st-project'); st.click('.modal-bg button:has-text("Megnyitás"), .modal button:has-text("Megnyitás")', timeout=15000); st.wait_for_timeout(400)
    st.bring_to_front(); st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); gy.bring_to_front()
    byte = "(n) => { const S = TaltosStudio.S, a = TPLC.parseAddress(S.project.tags.find((t) => t.name === n).addr); return S.sim.vm.mem[0][a.offset]; }"; word = byte.replace('S.sim.vm.mem[0][a.offset]', 'S.sim.vm.mem[0][a.offset] * 256 + S.sim.vm.mem[0][a.offset + 1]')
    gy.wait_for_function('F.sim.heat === 2500 && F.sim.mist === 1000', timeout=25000); check(True, 'hideg, száraz szoba: a Studio programja bekapcsolja a radiátort és a párásítót')
    # szobaadatok a Tulajdonságok lapon
    gy.click('[data-tab="elem"]'); check(gy.locator('[data-room]').count() >= 3, 'a szoba beállításai a Tulajdonságok lapon'); gy.locator('[data-room="speed"]').first.fill('60'); gy.keyboard.press('Tab'); check(gy.evaluate('F.doc.room.speed') == 60, 'a szoba órája állítható')
    gy.wait_for_function('F.sim.room.t > 12', timeout=60000); near = lambda: abs(st.evaluate(word, 'B1_Homerseklet_Nyers') / 10 - gy.evaluate("F.sim.st.get(elem('B1').id).mt")); diffs = []
    for _ in range(8): diffs.append(near()); gy.wait_for_timeout(400)
    check(st.evaluate(byte, 'B1_Allapot') == 0 and min(diffs) < 0.3, 'a Studio ugyanazt a hőmérsékletet látja, mint az érzékelő: ' + str([round(x, 2) for x in diffs]))
    gy.evaluate("Object.assign(F.me, { x: -1.45, y: 1.62, z: 1.95, yaw: 0.55, pitch: -0.2 })"); gy.wait_for_timeout(900); gy.screenshot(path=out + '/gyar_klima_szoba.png')
    gy.evaluate('F.sim.room.t = 20.5')   # a felfűtés elejét átugorjuk
    gy.wait_for_function('F.sim.room.t > 21.5 && F.sim.heat === 0', timeout=240000); check(True, 'a kért hőmérsékletnél a radiátor kikapcsol')
    # szellőztetés kézzel: a szoba látványosan visszaesik
    setm = "([n, v]) => { const S = TaltosStudio.S, a = TPLC.parseAddress(S.project.tags.find((t) => t.name === n).addr), m = S.sim.vm.mem[2]; m[a.offset] = v ? m[a.offset] | 1 << a.bit : m[a.offset] & ~(1 << a.bit); }"
    st.evaluate(setm, ['Szell_kezi', 1]); st.evaluate(setm, ['Uzem', 0]); gy.wait_for_function('F.sim.vent === 300 && !F.sim.heat', timeout=10000); gy.locator('text=300 m³/h').first.wait_for(state='attached', timeout=5000); check(True, 'szellőztetés kézzel')
    gy.evaluate("Object.assign(F.me, { x: -2.1, y: 1.62, z: 2.6, yaw: 0.35, pitch: -0.08 })"); gy.wait_for_timeout(900); gy.screenshot(path=out + '/gyar_klima_szelloztet.png')
    gy.wait_for_function('F.sim.room.t < 14', timeout=240000); check(True, 'szellőztetve visszaesik a hőmérséklet'); st.evaluate(setm, ['Szell_kezi', 0]); st.evaluate(setm, ['Uzem', 1]); gy.wait_for_function('!F.sim.vent && F.sim.heat', timeout=10000)
    # rossz slave-cím: időtúllépés a Studióban, az Ellenőrzés megmondja, miért
    gy.evaluate("elem('B1').p.slave = 7; F.touched()"); st.wait_for_function('() => (' + byte + ")('B1_Allapot') === 1", timeout=15000); gy.wait_for_function('F.sim.heat === 0 && F.sim.mist === 0', timeout=10000); gy.wait_for_timeout(900); check('nem kérdezi' in gy.inner_text('#io'), 'rossz cím: ' + gy.inner_text('#io .tbl')[:120]); gy.evaluate("elem('B1').p.slave = 1; F.touched()")
    st.wait_for_function('() => (' + byte + ")('B1_Allapot') === 0", timeout=15000); check(True, 'jó címmel újra felel')
    gy.evaluate("Object.assign(F.me, { x: 0.1, y: 1.62, z: 2.1, yaw: 0, pitch: -0.12 })"); gy.wait_for_timeout(900); gy.screenshot(path=out + '/gyar_klima_fal.png')
    b.close()
srv.shutdown()
print('HIBÁK: ' + str(errors) if errors else 'Minden rendben.')
sys.exit(1 if errors else 0)
