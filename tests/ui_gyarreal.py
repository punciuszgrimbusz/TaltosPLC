# Valódi PLC a Táltos Gyárban: a PC-n futó firmware (serial_bridge.js) programja mozgatja a Gyár gépét, a Studio USB-n közvetít.
# Bekapcsolás, gép és megfigyelés, USB-hiba, a Gyár bezárása, kilépés, szimulált üzemben maradt lap.
# Futtatás: node tools/build.js && (cd factory && npm run build) && python3 tests/ui_gyarreal.py [kimeneti_mappa]
import sys, os, re, subprocess
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
FAKE = re.search(r'FAKE_SERIAL = """(.*?)"""', open(here + '/ui_wifi.py', encoding='utf-8').read(), re.S).group(1)
errors = []
def check(c, m):
    print(('  ok  ' if c else ' HIBA ') + m)
    if not c: errors.append(m)
br = subprocess.Popen(['node', here + '/serial_bridge.js'], stdout=subprocess.PIPE, text=True)
base = 'http://127.0.0.1:' + br.stdout.readline().split()[1] + '/'
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        cx = b.new_context(viewport={'width': 1500, 'height': 900})
        def page(url, ready, init=None):
            pg = cx.new_page()
            if init: pg.add_init_script(init)
            pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
            pg.goto(url); pg.wait_for_function(ready, timeout=60000); return pg
        st = page(base, 'window.TaltosStudio', FAKE)
        st.evaluate("() => TaltosStudio.loadProject(TPLC.createProject(), '')")
        gy = page(base + 'gyar/', 'window.TaltosGyar')
        gy.click('#m-studio'); gy.wait_for_selector('#st-project'); gy.click('#st-project')
        st.wait_for_selector('text=A Táltos Gyár átadta'); st.click('.modal-bg button:has-text("Megnyitás"), .modal button:has-text("Megnyitás")')
        gy.wait_for_function("TaltosGyar.A.link.cur && TaltosGyar.A.link.state === 'NINCS PROGRAM'")
        # a Studióban a valódi (PC-n futó) lap
        S = 'TaltosStudio.S'
        st.evaluate(f"() => {{ {S}.card = 'online'; }}")
        st.click('.target button:has-text("ESP32")'); st.click('button:has-text("Kapcsolódás USB-n…")')
        st.wait_for_timeout(600)
        if st.locator('button:has-text("Kapcsolódás így is")').count(): st.click('button:has-text("Kapcsolódás így is")')
        st.wait_for_function(f'{S}.link && {S}.plc')
        st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); st.wait_for_function(f"{S}.plc && {S}.plc.state === 'RUN'", timeout=20000)
        st.wait_for_selector('#btn-real-on'); check(True, 'a program a lapon fut, a kártya felkínálja a valódi PLC-t')
        st.click('#btn-real-on'); st.wait_for_selector('#real-outs'); st.screenshot(path=out + '/gyarreal_kerdes.png')
        st.click('.modal button:has-text("Indítás")')
        gy.wait_for_function("TaltosGyar.A.link.state === 'RUN' && TaltosGyar.A.link.real"); check('valódi PLC' in gy.inner_text('#st-driver'), 'a Gyár tudja, hogy valódi PLC hajtja: ' + gy.inner_text('#st-driver'))
        gy.click('#play'); st.wait_for_function(f"TPLC && {S}.plc.proc === 1", timeout=5000)
        press = "(d) => { const A = TaltosGyar.A; A.sim.press(A.scene.elems.find((e) => e.name === 'Start').id, d); }"
        gy.wait_for_timeout(300); gy.evaluate(press, True); gy.wait_for_function("TaltosGyar.A.link.q[0] & 8", timeout=5000); gy.evaluate(press, False)
        gy.wait_for_function('TaltosGyar.A.sim.spawned > 1', timeout=40000); check(True, 'Start a Gyárban → a lapon futó program mozgatja a szalagot és az adagolót')
        if not st.evaluate(S + '.monitor'): st.keyboard.press('Control+m')
        st.wait_for_function(f'{S}.snap && {S}.snap.mem[0][0] & 2'); check(st.evaluate(f'{S}.monitor') and 'valódi PLC' in st.inner_text('#status'), 'megfigyelés a futó lapon: a gép érzékelői látszanak')
        check(st.locator('.gy-tag').count() == 6, 'a Gyár által adott bemenetek jelölve: ' + str(st.locator('.gy-tag').count()))
        n0 = gy.evaluate('[TaltosGyar.A.link.got, performance.now()]'); st.wait_for_timeout(3000); n1 = gy.evaluate('[TaltosGyar.A.link.got, performance.now()]')
        check(gy.evaluate('TaltosGyar.A.link.online'), f'folyamatos kapcsolat, {(n1[0]-n0[0])/(n1[1]-n0[1])*1000:.0f} válasz/s')
        st.screenshot(path=out + '/gyarreal_studio.png'); gy.screenshot(path=out + '/gyarreal_gyar.png')
        # USB-hiba: a gép megáll, visszatéréskor folytatódik
        st.evaluate('() => { window.__serialDown = true; }'); gy.wait_for_function("TaltosGyar.A.link.state === 'NINCS KAPCSOLAT'", timeout=15000)
        check(gy.evaluate('TaltosGyar.A.link.q.every((x) => !x)'), 'USB-hiba: a gép kimenetei 0-k')
        st.wait_for_timeout(1700); st.evaluate('() => { window.__serialDown = false; }')
        gy.wait_for_function("TaltosGyar.A.link.state === 'RUN'", timeout=20000); check(st.evaluate(S + '.plc.state') == 'RUN', 'az USB visszatér: a kapcsolat magától folytatódik, a CPU közben futott')
        # a Gyár bezárása: a bemenetek 0-k, a lap nem áll vissza a lábaira
        gy.close(run_before_unload=False); st.wait_for_function('!document.querySelector("#st-gyar")', timeout=8000); st.wait_for_timeout(1300)
        check(st.evaluate(S + '.plc.proc') == 1 and st.locator('#gy-real').count() == 1 and st.evaluate(S + '.snap.mem[0][0]') == 0, 'a Gyár bezárva: a bemenetei 0-k, a lap szimulált üzemben marad')
        # „Vissza a szimulátorra…”: a lap is kilép, a PLC saját állapotjelentése szerint
        info = f"() => {S}.link.info().then((i) => [i.proc, i.state])"
        st.click('#btn-real-off'); st.click('.modal button:has-text("Kilépés")'); st.wait_for_selector('#btn-real-on', timeout=8000); st.wait_for_timeout(1500); i = st.evaluate(info)
        check(i == [0, 'STOP'] and not st.locator('#gy-left').count(), 'vissza a szimulátorra: a lap is kilépett a szimulált üzemből: ' + str(i))
        # ha a lap nem válaszol a kilépésre, azt a felhasználó látja, és a kártyáról újra megpróbálhatja
        st.click('#btn-real-on'); st.click('.modal button:has-text("Indítás")'); st.wait_for_function(f"{S}.plc.proc === 1")
        st.evaluate(f"() => {{ const L = {S}.link; L.procOff = () => {{ delete L.procOff; return Promise.reject(new Error('próba')); }}; }}")
        st.click('#btn-real-off'); st.click('.modal button:has-text("Kilépés")'); st.wait_for_selector('text=A PLC nem lépett ki a szimulált üzemből'); st.wait_for_selector('#gy-left'); check(True, 'sikertelen kilépés: hibaüzenet, a kártyán figyelmeztetés és újabb gomb')
        # a Studio szabálytalan bezárása után a lap jelzi, hogy szimulált üzemben maradt
        st.reload(); st.wait_for_function('window.TaltosStudio'); st.evaluate("() => TaltosStudio.loadProject(TPLC.createProject(), '')"); st.evaluate(f"() => {{ {S}.card = 'online'; }}")
        if st.locator('.target button.on:has-text("ESP32")').count() == 0: st.click('.target button:has-text("ESP32")')
        st.click('button:has-text("Kapcsolódás USB-n…")'); st.wait_for_selector('#gy-left', timeout=15000); check(True, 'szimulált üzemben maradt lap: figyelmeztetés a kártyán')
        st.click('#btn-real-end'); st.click('.modal button:has-text("Kilépés")'); st.wait_for_function(f"{S}.plc.proc === 0 && {S}.plc.state === 'STOP'"); st.wait_for_selector('#gy-left', state='detached')
        check(True, 'kilépés: a CPU STOP-ban, a bemenetek újra a lábakról')
        b.close()
finally: br.kill()
print('\nHIBÁK: ' + '; '.join(errors) if errors else '\nValódi PLC a Gyárban: minden rendben.'); sys.exit(1 if errors else 0)
