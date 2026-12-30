# Mester mód ↔ Studio: projekt átadása a bekötött gépből, élő futás; robotpont húzása, szekrényelem beállítása séta közben.
# Futtatás: node tools/build.js && (cd factory && npm run build) && python3 tests/ui_mester_studio.py [kimeneti_mappa]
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
    cx = b.new_context(viewport={'width': 1440, 'height': 860}); cx.set_default_timeout(20000)
    def watch(pg):
        pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    st = watch(cx.new_page()); st.goto(base); st.wait_for_function('window.TaltosStudio')
    gy = watch(cx.new_page()); gy.goto(base + 'gyar/#mester'); gy.wait_for_function('window.TaltosGyar && TaltosGyar.A.mester', timeout=60000)
    gy.click('#m-studio'); gy.wait_for_selector('#st-project'); gy.screenshot(path=out + '/mester_studio_1.png')
    gy.click('#st-project'); st.wait_for_selector('text=A Táltos Gyár átadta'); st.click('.modal-bg button:has-text("Megnyitás"), .modal button:has-text("Megnyitás")')
    F = "TaltosGyar.A"
    gy.wait_for_function(F + ".link.cur && " + F + ".link.state === 'NINCS PROGRAM'"); check(st.evaluate('TaltosStudio.S.project.tags.length') >= 11, 'a projekt a Studióban: ' + str(st.evaluate('TaltosStudio.S.project.tags.map((t) => t.name).join(", ")')))
    st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); gy.wait_for_function(F + ".link.state === 'RUN'"); check(True, 'letöltve, RUN')
    gy.click('#play'); press = "(d) => { const A = TaltosGyar.A; A.sim.press(A.scene.elems.find((e) => e.name === 'Start').id, d); }"
    gy.wait_for_timeout(500); gy.evaluate(press, True); gy.wait_for_timeout(600); gy.evaluate(press, False)
    gy.wait_for_function('TaltosGyar.A.sim.spawned > 0', timeout=30000); check(True, 'a Studio programja a bekötésen át indítja a gépet')
    key = 'TaltosGyar.A.sim.output(TaltosGyar.A.scene.elems.find((e) => e.name === "Szalag").id + ".Fut")'; check(gy.evaluate(key) == 1, 'jár a szalag')
    gy.screenshot(path=out + '/mester_studio_2.png')
    gy.click('#w-gyar'); gy.wait_for_timeout(300); check(gy.evaluate('!TaltosGyar.A.mester'), 'vissza a Csarnokba'); gy.click('#w-mester'); gy.wait_for_timeout(300); check(gy.evaluate('TaltosGyar.A.mester && !TaltosGyar.A.sim'), 'világváltáskor a gép megáll')

    # távoli I/O: a Studio a Gyár állomását látja, onnan kap nevet
    gy.evaluate('TaltosGyar.A.dirty = false'); gy.click('#ex-btn'); gy.click('[data-ex=m-tavoli]'); gy.wait_for_timeout(400); st.evaluate('TaltosStudio.S.dirty = false'); gy.click('#m-studio'); gy.click('#st-project'); st.click('.modal button:has-text("Megnyitás")'); st.wait_for_timeout(500)
    gy.wait_for_function(F + ".link.state === 'NINCS PROGRAM'"); st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); gy.click('#play'); gy.wait_for_function(F + ".link.state === 'RUN'"); gy.wait_for_timeout(1500)
    rio = 'TaltosGyar.mester.F.doc.items.find((i) => i.name === "RIO1")'; dev = lambda: gy.evaluate(f'(() => {{ const s = TaltosGyar.mester.F.sim.st.get({rio}.id).dev; return [s.power, s.late, s.ip, !!s.par]; }})()'); check(dev()[1] is False and dev()[3], 'a PLC név szerint megtalálta az állomást, átadta a beállításait: ' + str(dev()))
    st.click('#tree .ti:has-text("Eszközök és hálózatok")'); st.wait_for_timeout(300); st.locator('.nv-fd').first.click(); st.click('#nv-name-assign'); st.wait_for_selector('#sn-tab tr[data-sn]'); check('Táltos Gyár' in st.inner_text('#sn-info') and 'rio1' in st.inner_text('#sn-tab'), 'az ablakban a Gyár állomása: ' + st.inner_text('#sn-tab').replace('\n', ' '))
    st.click('#sn-tab tr[data-sn]'); st.click('#sn-clear'); gy.wait_for_function(rio + '.p.nev === ""'); st.wait_for_timeout(1600); check('nincs eszközneve' in st.inner_text('#sn-tab') and 'Nem érhető el' in st.inner_text('[data-stdiag]') and dev()[1], 'név nélkül kiesik, a Studio jelzi: ' + st.inner_text('[data-stdiag]'))
    st.screenshot(path=out + '/mester_studio_nev.png'); st.click('#sn-assign'); gy.wait_for_function(rio + '.p.nev === "rio1"'); st.wait_for_timeout(1500); check(st.inner_text('[data-stdiag]') == '' and not dev()[1], 'név kiosztva a Studióból, újra él'); st.click('#sn-flash'); gy.wait_for_function(f'TaltosGyar.mester.F.sim.st.get({rio}.id).flash > 0'); check(True, 'villog a LED'); st.click('.modal .mf .btn')

    # robotpont húzása és szekrényelem beállítása
    gy.evaluate('TaltosGyar.freeze(true); TaltosGyar.A.dirty = false'); gy.click('#ex-btn'); gy.click('[data-ex=m-robot]'); gy.wait_for_timeout(300)
    draw = lambda n=2: gy.evaluate('(n) => { for (let i = 0; i < n; i++) TaltosGyar.draw(0.016); }', n)
    gy.evaluate('TaltosGyar.select([TaltosGyar.A.scene.elems.find((e) => e.type === "scara").id])'); draw()
    at = gy.evaluate('''() => { const v = TaltosGyar.view, r = v.r.domElement.getBoundingClientRect(); for (let y = r.top + 4; y < r.bottom; y += 5) for (let x = r.left + 4; x < r.right; x += 5) { const m = v.pickMark && v.pickMark({ clientX: x, clientY: y }); if (m) return [x, y, m.n]; } return null; }''')
    check(bool(at), 'a robot pontjai a képen: ' + str(at))
    if at:
        pt = '(n) => { const q = TaltosGyar.A.scene.elems.find((e) => e.type === "scara").p.points.find((x) => x.n === n); return [q.x, q.z]; }'; was = gy.evaluate(pt, at[2])
        gy.mouse.move(at[0], at[1]); draw(); gy.mouse.down(); gy.mouse.move(at[0] + 14, at[1] + 10, steps=4); draw(); gy.mouse.up(); draw(); check(gy.evaluate(pt, at[2]) != was, f'húzható pont: {was} → {gy.evaluate(pt, at[2])}'); gy.keyboard.press('Control+z'); draw(); check(gy.evaluate(pt, at[2]) == was, 'visszavonva')
    gy.click('#walk'); gy.wait_for_function('TaltosGyar.walk.on && !!document.pointerLockElement')
    step = lambda s=0.1: gy.evaluate('(s) => { for (let i = 0; i < s * 30; i++) TaltosGyar.walk.step(1 / 30); TaltosGyar.draw(0.016); }', s)
    gy.evaluate('''() => { const A = TaltosGyar.A, c = A.scene.elems.find((e) => e.type === 'kapcsoloszekreny'); Object.assign(TaltosGyar.walk.w.m, { x: c.x, z: c.z + 1.7, feet: 0, vy: 0, ground: true }); }'''); step(0.5)
    look = '''(n) => { const G = TaltosGyar, F = G.mester.F, i = F.doc.items.find((q) => q.name === n), C = G.view.cam.position, v = F.view.root.localToWorld(new C.constructor(i.x, i.y + 20, 40)), W = G.walk; W.yaw = Math.atan2(C.x - v.x, C.z - v.z); W.pitch = Math.atan2(v.y - C.y, Math.hypot(v.x - C.x, v.z - C.z)); }'''
    for _ in range(2): gy.evaluate(look, 'PLC'); gy.wait_for_timeout(60); step()
    hud = gy.inner_text('#hud'); check('PLC' in hud, 'a PLC a célkeresztben: ' + hud.replace('\n', ' | ')); gy.mouse.down(); gy.mouse.up(); step(); gy.wait_for_timeout(200); check(gy.locator('#pop').is_visible(), 'kattintásra beállítóablak'); gy.screenshot(path=out + '/mester_studio_3.png'); gy.keyboard.press('Escape'); gy.wait_for_timeout(200); check(not gy.locator('#pop').is_visible(), 'Esc bezárja')
    gy.evaluate('TaltosGyar.walk.set(false)'); draw(); gy.click('#top button:text-is("Súgó")'); gy.wait_for_timeout(150); t = gy.inner_text('.modal, .modal-bg'); check('Összeszerelés' in t and 'false' not in t, 'súgó a Mester módhoz'); gy.screenshot(path=out + '/mester_studio_4.png')
    b.close()
shutil.rmtree(site, ignore_errors=True)
print('\nHibák: ' + str(len(errors)) if errors else '\nMinden rendben.')
for e in errors: print(' - ' + e[:300])
sys.exit(1 if errors else 0)
