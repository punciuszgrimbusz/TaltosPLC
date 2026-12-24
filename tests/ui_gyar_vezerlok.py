# Klímavezérlők ipari hálózaton: a falon lévő fűtés-, párásítás- és szellőztetésvezérlő teljesítményét a Studio szimulált PLC-je Etherneten írja.
# Futtatás: node tools/build.js && (cd factory && npm run build) && python3 tests/ui_gyar_vezerlok.py [kimeneti_mappa]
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
    gy.click('#ex-btn'); gy.click('[data-ex="klimabusz"]'); gy.wait_for_function("TaltosGyar.fal.doc.items.some((i) => i.type === 'futesvez')")
    gy.evaluate("window.F = TaltosGyar.fal; F.mouse = true; F.setMode('studio'); F.sel = null; F.touched(); window.elem = (n) => F.doc.items.find((i) => i.name === n)")
    # paletta: minden elem a táblán belül van
    t = gy.evaluate("(() => { const l = F.view.tiles; return [l.length, Math.min(...l.map((x) => x.y0)), Math.max(...l.map((x) => x.x1))]; })()"); check(t[0] > 40 and t[1] >= 4, 'a paletta aljáról semmi nem lóg le: ' + str(t))
    look = lambda name, **m: (gy.evaluate("(m) => Object.assign(F.me, m)", m), gy.wait_for_timeout(1200), gy.screenshot(path=out + f'/{name}.png'))
    look('vezerlo_paletta', x=1.75, y=1.62, z=1.75, yaw=-0.5, pitch=-0.12)
    # átadás a Studiónak, letöltés
    gy.click('[data-tab="plc"]'); gy.wait_for_selector('#st-project'); gy.click('#st-project'); st.click('.modal-bg button:has-text("Megnyitás"), .modal button:has-text("Megnyitás")', timeout=15000); st.wait_for_timeout(400)
    st.bring_to_front(); check(st.evaluate("(() => { const d = TaltosStudio.S.sol.devices; return d.filter((x) => x.conn === 'eth' && x.type === 'mbdev').length === 3 && d.some((x) => x.type === 'netsw'); })()"), 'három ethernetes vezérlő és a switch a Studióban'); st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); gy.bring_to_front()
    word = "(n) => { const S = TaltosStudio.S, a = TPLC.parseAddress(S.project.tags.find((t) => t.name === n).addr), m = S.sim.vm.mem[a.area]; return m[a.offset] * 256 + m[a.offset + 1]; }"
    setm = "([n, v]) => { const S = TaltosStudio.S, g = S.project.tags.find((t) => t.name === n), a = TPLC.parseAddress(g.addr), m = S.sim.vm.mem[2]; if (g.type === 'Int') { m[a.offset] = v >> 8; m[a.offset + 1] = v & 255; } else m[a.offset] = v ? m[a.offset] | 1 << a.bit : m[a.offset] & ~(1 << a.bit); }"
    gy.wait_for_function('F.sim.heat > 2990', timeout=25000); check(True, 'hideg szoba: a Studio programja teljes teljesítményt kér a hálózaton')
    st.evaluate(setm, ['Auto', 0]); st.evaluate(setm, ['Kezi_futes', 40]); st.evaluate(setm, ['Kezi_szell', 50]); gy.wait_for_function('Math.round(F.sim.heat) === 1200 && Math.round(F.sim.vent) === 400', timeout=20000); st.wait_for_timeout(500); check(st.evaluate(word, 'KF1_Teljesitmeny') == 1200, 'kézi teljesítmény, és a visszaolvasott érték a Studióban')
    look('vezerlo_fal', x=-0.2, y=1.62, z=2.4, yaw=0, pitch=-0.05); look('vezerlo_kozel', x=-1.15, y=1.6, z=0.75, yaw=0, pitch=0.02); look('vezerlo_hmi', x=0.3, y=1.62, z=0.5, yaw=0, pitch=-0.05); look('vezerlo_szoba', x=-1.45, y=1.62, z=1.95, yaw=0.55, pitch=-0.2)
    gy.evaluate("F.sel = { k: 'elem', id: elem('KF1').id }; F.touched()"); gy.click('[data-tab="elem"]'); gy.wait_for_timeout(500); check('üzemel' in gy.inner_text('#side') and '1200 W' in gy.inner_text('#side'), 'a vezérlő állapota a Tulajdonságok lapon'); gy.screenshot(path=out + '/vezerlo_tulajdonsag.png')
    # rossz IP-cím: az Ellenőrzés megmondja, a vezérlő a felügyeleti idő után lekapcsol
    f = gy.locator('[data-p="ip"]').first; f.fill('192.168.0.77'); gy.keyboard.press('Tab'); gy.wait_for_function('F.sim.heat === 0', timeout=20000); gy.wait_for_timeout(900); check('192.168.0.77' in gy.inner_text('#io'), 'rossz IP-cím jelezve')
    f = gy.locator('[data-p="ip"]').first; f.fill('alma'); gy.keyboard.press('Tab'); check(gy.evaluate("elem('KF1').p.ip") == '192.168.0.77', 'hibás IP-cím elutasítva'); gy.evaluate("elem('KF1').p.ip = '192.168.0.11'; F.touched()"); gy.wait_for_function('Math.round(F.sim.heat) === 1200', timeout=20000)
    st.bring_to_front(); st.locator('#tree').get_by_text('Eszközök és hálózatok', exact=True).dblclick(); st.wait_for_timeout(600); st.screenshot(path=out + '/vezerlo_studio.png')
    b.close()
srv.shutdown()
print('HIBÁK: ' + str(errors) if errors else 'Minden rendben.')
sys.exit(1 if errors else 0)
