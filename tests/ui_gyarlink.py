# Táltos Gyár ↔ Studio élő kapcsolat két böngészőablakkal: projekt átadása, letöltés, monitorozás futó gép mellett, háttérlap, bontás.
# Futtatás: node tools/build.js && (cd factory && npm run build) && python3 tests/ui_gyarlink.py [kimeneti_mappa]
import sys, os, shutil, tempfile, threading, functools, http.server
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
dist = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist'))
# a webes elrendezés: / = Studio, /gyar/ = Gyár
site = tempfile.mkdtemp(); os.makedirs(site + '/gyar')
shutil.copy(dist + '/TaltosPLC.html', site + '/index.html'); shutil.copy(dist + '/TaltosGyar.html', site + '/gyar/index.html')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=site)); threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_port}/'
errors = []
ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
def check(c, m):
    print(('  ok  ' if c else ' HIBA ') + m)
    if not c: errors.append(m)
with sync_playwright() as p:
    headed = '--headed' in sys.argv      # xvfb-run alatt: valódi háttérlapok (a fejléc nélküli böngészőben minden lap látható)
    b = p.chromium.launch(headless=not headed, executable_path='/usr/bin/google-chrome', args=ARGS)
    def watch(pg):
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'favicon' not in m.text and '404' not in m.text else None); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    def run(cx, su, gu, tag):
        st = watch(cx.new_page()); st.goto(su); st.wait_for_function('window.TaltosStudio')
        gy = watch(cx.new_page()); gy.goto(gu); gy.wait_for_function('window.TaltosGyar', timeout=60000)
        kinds = '''() => { const A = TaltosGyar.A, k = (n) => A.sim.byId.get(A.scene.elems.find((e) => e.name === n).id).count + 0; return { ms: A.sim.ms, sp: A.sim.spawned }; }'''
        gy.click('#m-studio'); gy.wait_for_selector('#st-project')
        check('nincs benne PLC' in gy.inner_text('#side'), tag + 'a Gyár látja az üres Studiót')
        gy.click('#st-project'); st.wait_for_selector('text=A Táltos Gyár átadta'); st.click('.modal-bg button:has-text("Megnyitás"), .modal button:has-text("Megnyitás")')
        gy.wait_for_function("TaltosGyar.A.link.cur && TaltosGyar.A.link.state === 'NINCS PROGRAM'")
        check(st.evaluate('TaltosStudio.S.project.tags.length') == 13, tag + 'a projekt a Studióban, a Gyár kapcsolódott a PLC-hez')
        check(gy.locator('#io tr[data-io="Szalag_Fut"] td').nth(4).inner_text() == 'Szalag', tag + 'a változónevek a Studióból jönnek')
        st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); gy.wait_for_function("TaltosGyar.A.link.state === 'RUN'")
        gy.click('#play'); st.wait_for_function('TaltosStudio.S.sim.vm.getBit(0, 0, 1) === 1')
        check(True, tag + 'a gép érzékelői a Studio bemenetein')
        press = "(d) => { const A = TaltosGyar.A; A.sim.press(A.scene.elems.find((e) => e.name === 'Start').id, d); }"
        gy.evaluate(press, True); st.wait_for_function('TaltosStudio.S.sim.vm.getBit(1, 0, 3) === 1'); gy.evaluate(press, False)
        gy.wait_for_function("TaltosGyar.A.sim.spawned > 0", timeout=20000); check(True, tag + 'Start → a Studio programja elindítja a gépet')
        # monitorozás a Studióban, futó gép mellett
        if not st.evaluate('TaltosStudio.S.monitor'): st.keyboard.press('Control+m')
        st.wait_for_timeout(600)
        check('Táltos Gyár: Válogatószalag' in st.inner_text('#status') and 'Megfigyelés' in st.inner_text('#status'), tag + 'állapotsor: Gyár + megfigyelés')
        check(st.locator('#gyar-card').inner_text().count('élő') == 1 and st.locator('.gy-tag').count() == 6, tag + 'a hajtott bemenetek jelölve: ' + str(st.locator('.gy-tag').count()))
        check(st.locator('button.sw[data-io="%I0.1"].on').count() == 1, tag + 'a Stop bemenet élő értéke látszik a kapcsolón: ' + st.evaluate('''() => JSON.stringify([TaltosStudio.S.card, TaltosStudio.S.sim.vm.mem[0][0], [...document.querySelectorAll('button.sw')].map((e) => e.className)])'''))
        st.screenshot(path=f'{out}/gyarlink_studio{tag.strip(": ")}.png'); gy.screenshot(path=f'{out}/gyarlink_gyar{tag.strip(": ")}.png')
        return st, gy, press
    # valódi háttérlaphoz egy ablakban, két fülön kell futniuk
    cx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), headless=False, executable_path='/usr/bin/google-chrome', args=ARGS, viewport={'width': 1500, 'height': 900}) if headed else b.new_context(viewport={'width': 1500, 'height': 900})
    st, gy, press = run(cx, base, base + 'gyar/', '')
    if headed:   # a Playwright alapból minden lapot láthatónak mutat: ezt itt kikapcsoljuk
        for q in (st, gy): cx.new_cdp_session(q).send('Emulation.setFocusEmulationEnabled', {'enabled': False})
    # RTT és ciklus mindkét lap előtérben léte mellett
    for front, name in ((st, 'Studio elöl'), (gy, 'Gyár elöl')):
        front.bring_to_front(); front.wait_for_timeout(500)
        f = '() => ({ ms: TaltosGyar.A.sim.ms, seq: TaltosGyar.A.link.seq, got: TaltosGyar.A.link.got, h: document.hidden })'
        a, s0, t0 = gy.evaluate(f), st.evaluate('({ n: TaltosStudio.S.sim.scans, h: document.hidden })'), gy.evaluate('performance.now()')
        front.wait_for_timeout(15000 if headed else 4000)
        c, s1, t1 = gy.evaluate(f), st.evaluate('({ n: TaltosStudio.S.sim.scans })'), gy.evaluate('performance.now()')
        r = (c['ms'] - a['ms']) / (t1 - t0)
        print(f"      {name}: a gép {r:.2f}× valós idő, {(s1['n'] - s0['n']) / (t1 - t0) * 1000:.0f} PLC-ciklus/s, függő válasz {c['seq'] - c['got']}, rejtett: Gyár {a['h']}, Studio {s0['h']}")
        check(r > 0.6 and s1['n'] - s0['n'] > 100, name + ': a gép és a PLC is fut')
    # program módosítása és letöltése futás közben: azonnal a gépen hat
    st.bring_to_front()
    st.evaluate("() => { const T = TaltosStudio; T.mutate(() => { const n = T.S.project.blocks[0].networks[1]; n.root.items[0].k = 'NC'; }); }")   # a szalag most üzem nélkül is fut
    st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")')
    gy.wait_for_function("(() => { const A = TaltosGyar.A; return A.sim.value(A.scene.elems.find((e) => e.name === 'Szalag').id + '.Fut') === 1 && A.link.q[0] === 0x13; })()"); check(gy.evaluate('TaltosGyar.A.sim.ms') > 1000, 'módosított program letöltve: az új program azonnal a gépen hat, a gép nem indul újra')
    # STOP a Studióban, majd a Gyár lapja bezárul: a hajtott bemenetek 0-ra esnek
    st.click('#cards button:text-is("STOP")') if st.locator('#cards button:text-is("STOP")').count() else st.evaluate("TaltosStudio.S.sim.state = 'STOP'")
    gy.wait_for_function("TaltosGyar.A.link.state === 'STOP'"); check(True, 'STOP átér a Gyárba')
    # jelek átadása változóként
    gy.click('#stop'); gy.evaluate("() => { const G = TaltosGyar, e = G.A.scene.elems.find((x) => x.name === 'Szalag'); e.io.Vissza = '%Q0.5'; G.touched(); }"); gy.click('#side [data-tab=plc]'); gy.click('#st-tags')
    st.wait_for_function("TaltosStudio.S.project.tags.some((t) => t.name === 'Szalag_Vissza' && t.addr === '%Q0.5')"); check(True, 'új jel PLC-változóként a Studióban')
    # kevés a PLC lába: a Gyárból kért bővítés szimulált PLC-re vált, a program megmarad
    gy.evaluate("() => { const G = TaltosGyar, e = G.A.scene.elems.find((x) => x.name === 'Jelzo'); e.io.Sarga = '%Q30.5'; G.touched(); }"); gy.click('#side [data-tab=plc]'); gy.screenshot(path=f'{out}/gyarlink_bovites.png'); gy.click('#plc-grow')
    st.wait_for_selector('text=Kérés a Táltos Gyárból'); n0 = st.evaluate('TaltosStudio.S.project.blocks[0].networks.length'); st.click('.modal button:has-text("Váltás")')
    gy.wait_for_function("TaltosGyar.A.link.pins && TaltosGyar.A.link.pins.has('%Q30.5')"); check(gy.locator('#plc-grow').count() == 0 and gy.inner_text('#st-cpu') == 'Táltos SIM' and st.evaluate('TaltosStudio.S.project.blocks[0].networks.length') == n0, 'bővítés szimulált PLC-re a Gyárból')
    st.wait_for_function('TaltosStudio.S.sim.vm.getBit(0, 0, 1) === 0'); check(st.locator('#st-gyar').count() == 1, 'álló gépnél a kapcsolat él, a bemenetek felszabadulnak')
    gy.close(run_before_unload=False); st.wait_for_function("!document.querySelector('#st-gyar')", timeout=8000); check(True, 'a Gyár bezárása: a kapcsolat bontva')
    cx.close()
    # letöltött fájlokból (file://) is működik
    cx = b.new_context(viewport={'width': 1500, 'height': 900}); run(cx, 'file://' + dist + '/TaltosPLC.html', 'file://' + dist + '/TaltosGyar.html', 'fajl: '); cx.close(); b.close()
shutil.rmtree(site)
print('HIBÁK:', errors) if errors else print('Élő kapcsolat: rendben')
sys.exit(1 if errors else 0)
