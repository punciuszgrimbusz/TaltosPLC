# HMI-elem a Táltos Gyárban: képek és értékek a Studióból, kezelés a 3D-képen, a tulajdonságlapon, a csarnokban és a gyakorlófalon.
# Futtatás: node tools/build.js && (cd factory && npm run build) && python3 tests/ui_gyar_hmi.py [kimeneti_mappa]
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
    gy = watch(cx.new_page()); gy.goto(base + 'gyar/'); gy.wait_for_function('window.TaltosGyar', timeout=60000)
    def give():      # a Gyár projektje a Studióba, majd letöltés a szimulátorba
        st.click('.modal-bg button:has-text("Megnyitás"), .modal button:has-text("Megnyitás")', timeout=15000); st.wait_for_timeout(400)
    def download(): st.bring_to_front(); st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); gy.bring_to_front()
    mbit = 'TaltosStudio.S.sim.vm.getBit(2, %d, %d) === %d'
    # ---- csarnok ----
    gy.click('#ex-btn'); gy.click('[data-ex="hmi"]'); gy.wait_for_function("TaltosGyar.A.scene.elems.some((e) => e.type === 'hmi')"); gy.click('#m-studio'); gy.wait_for_selector('#st-project')
    gy.evaluate("window.cl = () => { const A = TaltosGyar.A; return A.hmi.get(A.scene.elems.find((e) => e.type === 'hmi').id); }")
    gy.click('#st-project'); give(); gy.wait_for_function("cl().note === 'program'", timeout=20000); check(True, 'letöltés előtt a panel azt írja: nincs program')
    download(); gy.wait_for_function('cl().online && cl().model', timeout=20000); check(True, 'letöltés után megjelenik a Studióban tervezett kép')
    gy.click('#play'); gy.wait_for_timeout(600)
    # a 3D-képen: a Start gomb helye a képernyőn
    spot = '''(t) => { const A = TaltosGyar.A, c = cl(), o = c.screen.objects.find((q) => q.text === t && q.type === 'button'), v = TaltosGyar.view || A.view, m = [...v.elems.values()].map((x) => x.screen).find(Boolean).m, z = c.model.size, k = Math.min(1000 / z.w, 600 / z.h);
      const u = ((o.x + o.w / 2) * k + (1000 - z.w * k) / 2) / 1000, w = ((o.y + o.h / 2) * k + (600 - z.h * k) / 2) / 600, g = m.geometry.parameters, q = m.position.clone().set((u - 0.5) * g.width, (0.5 - w) * g.height, 0).applyMatrix4(m.matrixWorld).project(v.cam), r = document.querySelector('#stage canvas').getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }'''
    q = gy.evaluate(spot, 'Start'); gy.mouse.move(*q); gy.mouse.down(); gy.wait_for_timeout(150); gy.mouse.up()
    st.wait_for_function(mbit % (0, 0, 1), timeout=25000); check(True, 'a 3D-képen megnyomott Start elindítja a gépet a Studióban')
    gy.wait_for_timeout(300); check(st.evaluate(mbit % (1, 0, 0)), 'elengedve a gomb 0')
    gy.screenshot(path=out + '/gyar_hmi_csarnok.png')
    # tulajdonságlap: élő, kezelhető tükör; választható HMI
    gy.evaluate("() => { const A = TaltosGyar.A; TaltosGyar.select([A.scene.elems.find((e) => e.type === 'hmi').id]); }")
    if gy.locator('.hmi-mirror').count():
        check(gy.locator('select[data-p="hmi"] option').count() == 2 and 'HMI_panel' in gy.inner_text('select[data-p="hmi"]'), 'a Studio HMI-jei választhatók')
        r = gy.locator('.hmi-mirror').bounding_box(); gy.mouse.move(r['x'] + r['width'] * 0.17, r['y'] + r['height'] * 0.6); gy.mouse.down(); gy.wait_for_timeout(200); gy.mouse.up(); st.wait_for_function(mbit % (0, 0, 0), timeout=25000); check(True, 'Stop a tulajdonságlap tükrén')
        gy.click('#hmi-big'); gy.wait_for_selector('.hmi-mirror.nagy'); gy.wait_for_timeout(300); gy.screenshot(path=out + '/gyar_hmi_nagy.png'); gy.click('.modal button:has-text("Bezárás")')
    else: check(False, 'a tulajdonságlapon nincs kijelző')
    # a HMI képének átszerkesztése a Studióban új letöltés nélkül is megjelenik, új változó viszont letöltést kér
    st.evaluate("() => TaltosStudio.mutate(() => { const S = TaltosStudio.S, d = S.sol.devices.find((x) => x.type === 'hmipanel'); d.hmi.screens[0].objects.find((o) => o.text === 'Start').text = 'INDÍTÁS'; })")
    gy.wait_for_function("cl().screen && cl().screen.objects.some((o) => o.text === 'INDÍTÁS')", timeout=25000); check(True, 'a képernyő szerkesztése azonnal látszik')
    st.evaluate("() => TaltosStudio.mutate(() => { const S = TaltosStudio.S, d = S.sol.devices.find((x) => x.type === 'hmipanel'), o = d.hmi.screens[0].objects.find((o) => o.type === 'lamp'); o.tag = '\"Zold_lampa\"'; S.project.blocks[0].networks.pop(); })")
    gy.wait_for_timeout(800); check(gy.evaluate('cl().online'), 'megváltozott programnál a letöltött kép marad')
    download(); gy.wait_for_timeout(1200); check(gy.evaluate('cl().online'), 'letöltés után az új kép él')
    # séta közben, célkereszttel: a kijelző nyomása ugyanúgy a Studio szimulátorát írja
    gy.evaluate('''() => { const A = TaltosGyar.A, W = A.walk, e = A.scene.elems.find((x) => x.type === 'hmi'), c = cl(), o = c.screen.objects.find((q) => q.text === 'Nullázás'), v = TaltosGyar.view; TaltosGyar.select([]); W.set(true); const P = [...v.elems.values()].map((x) => x.screen).find(Boolean).m, g = P.geometry.parameters, k = Math.min(1000 / 800, 600 / 480), t = P.position.clone().set((((o.x + o.w / 2) * k + (1000 - 800 * k) / 2) / 1000 - 0.5) * g.width, (0.5 - (o.y + o.h / 2) / 480) * g.height, 0).applyMatrix4(P.matrixWorld);
      W.w.spot(e.x, e.z + 2.5); TaltosGyar.draw(); const q = v.cam.position, d = [t.x - q.x, t.y - q.y, t.z - q.z]; W.yaw = Math.atan2(-d[0], -d[2]); W.pitch = Math.atan2(d[1], Math.hypot(d[0], d[2])); }''')
    gy.wait_for_timeout(500); gy.screenshot(path=out + '/gyar_hmi_seta.png'); check('kezelése' in gy.inner_text('#hud'), 'célkereszt a kijelzőn: ' + gy.inner_text('#hud').replace('\n', ' / ')); gy.evaluate('TaltosGyar.A.walk.down(false)'); st.wait_for_function(mbit % (1, 2, 1), timeout=25000); gy.evaluate('TaltosGyar.A.walk.release()'); st.wait_for_function(mbit % (1, 2, 0), timeout=25000); check(True, 'a panel séta közben is nyomható'); gy.evaluate('TaltosGyar.A.walk.set(false)')
    # ---- gyakorlófal ----
    gy.evaluate("location.hash = '#gyakorlofal'"); 
    if gy.evaluate("TaltosGyar.A.world") != 'fal': gy.click('button:has-text("Gyakorlófal")')
    gy.wait_for_function("TaltosGyar.A.world === 'fal' && TaltosGyar.fal.sim"); gy.click('#ex-btn'); gy.click('[data-ex="hmi"]'); gy.wait_for_function("TaltosGyar.fal.doc.items.some((i) => i.type === 'hmi')")
    gy.evaluate("window.F = TaltosGyar.fal; F.mouse = true; F.setMode('studio'); window.cl = () => F.hmi.get(F.doc.items.find((i) => i.type === 'hmi').id)")
    gy.click('[data-tab="plc"]'); gy.wait_for_selector('#st-project'); gy.click('#st-project'); give(); download(); gy.wait_for_function('cl().online && cl().model', timeout=20000); check(True, 'a falon bekötött panel él')
    fpos = '''(t) => { const c = cl(), i = F.doc.items.find((q) => q.type === 'hmi'), s = F.parts.hmi.screen(i.p), o = c.screen.objects.find((q) => q.text === t), r = document.querySelector('#stage canvas').getBoundingClientRect(), [x, y] = F.model.toWall(i, s.x + ((o.x + o.w / 2) / 800 - 0.5) * s.w, s.y + (0.5 - (o.y + o.h / 2) / 480) * s.h), [u, v] = F.view.screenOf(x, y, 41); return [r.left + u * r.width, r.top + v * r.height]; }'''
    q = gy.evaluate(fpos, 'Automata: KI'); gy.mouse.move(*q); gy.wait_for_timeout(300); gy.mouse.down(); gy.wait_for_timeout(100); gy.mouse.up(); st.wait_for_function(mbit % (0, 1, 1), timeout=25000); check(True, 'érintés a falon lévő panelen')
    gy.wait_for_function("F.sim.st.get(F.doc.items.find((i) => i.name === 'A1').id).x > 50", timeout=20000); check(True, 'a henger mozog')
    gy.wait_for_timeout(500); gy.screenshot(path=out + '/gyar_hmi_fal.png')
    # hálózati kábel kihúzása: megszakad, az ellenőrzés jelzi
    gy.evaluate("() => { const h = F.doc.items.find((i) => i.type === 'hmi').id; F.doc.cables = F.doc.cables.filter((c) => !(c.a[0] === h && c.a[1] === 'NET') && !(c.b[0] === h && c.b[1] === 'NET')); F.touched(); }")
    gy.wait_for_function('!cl().online', timeout=8000); gy.wait_for_timeout(900); check('hálózati kábel' in gy.inner_text('#io'), 'az ellenőrzés jelzi a hiányzó kábelt'); gy.screenshot(path=out + '/gyar_hmi_fal_kabel.png')
    # paletta és a panel közelről
    gy.evaluate("() => { Object.assign(F.me, { x: 2.3, y: 1.62, z: 1.9, yaw: -0.5, pitch: -0.1 }); }"); gy.wait_for_timeout(700); gy.screenshot(path=out + '/gyar_hmi_paletta.png')
    gy.evaluate("() => { Object.assign(F.me, { x: 0.45, y: 1.62, z: 0.95, yaw: 0, pitch: 0 }); }"); gy.wait_for_timeout(700); gy.screenshot(path=out + '/gyar_hmi_kozel.png')
    # RS485: csavart érpár a PLC és a panel közt, két kattintással
    port = '''(n) => { const i = F.doc.items.find((q) => q.type === n), p = F.model.portPos(F.doc, [i.id, 'RS'], 0), r = document.querySelector('#stage canvas').getBoundingClientRect(), [u, v] = F.view.screenOf(p.x, p.y, p.z - 18); return [r.left + u * r.width, r.top + v * r.height]; }'''
    for n in ('plc', 'hmi'): q = gy.evaluate(port, n); gy.mouse.move(*q); gy.wait_for_timeout(500); gy.mouse.down(); gy.wait_for_timeout(120); gy.mouse.up(); gy.wait_for_timeout(400)
    check(gy.evaluate("(() => { const f = (t) => F.doc.items.find((i) => i.type === t); return F.sim.rtuWhy(f('hmi'), f('plc')) === '' && F.model.isBus(F.doc, F.doc.cables[F.doc.cables.length - 1]); })()"), 'RS485-kábel bekötve')
    gy.wait_for_timeout(2500); gy.screenshot(path=out + '/gyar_hmi_rs485.png'); gy.click('[data-tab="elem"]'); gy.check('#c-swap'); gy.wait_for_timeout(300); check(gy.evaluate("(() => { const f = (t) => F.doc.items.find((i) => i.type === t); return /cserélve/.test(F.sim.rtuWhy(f('hmi'), f('plc'))); })()"), 'felcserélt erek'); gy.uncheck('#c-swap')
    gy.evaluate("() => { const i = F.doc.items.find((q) => q.type === 'hmi'); Object.assign(F.me, { x: i.x / 1000 - 0.05, y: 0.6 + i.y / 1000 - 0.1, z: 0.42, yaw: 0, pitch: 0 }); }"); gy.wait_for_timeout(1200); gy.screenshot(path=out + '/gyar_hmi_rs485_kozel.png')
    b.close()
srv.shutdown()
print('HIBÁK: ' + str(errors) if errors else 'Minden rendben.')
sys.exit(1 if errors else 0)
