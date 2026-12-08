# Felület füstteszt: betölti a Studio-t, letölt a szimulátorba, megfigyel, képernyőképeket készít.
# Futtatás: python3 tests/ui_smoke.py [kimeneti_mappa]
import sys, os, time
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950})
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url)
    pg.wait_for_timeout(600)
    pg.screenshot(path=f'{out}/01_start.png')
    pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(200)
    pg.wait_for_timeout(200)
    # Letöltés a szimulátorba
    pg.keyboard.press('Control+l')
    pg.wait_for_timeout(300)
    pg.click('.modal .btn.pri')
    pg.wait_for_timeout(300)
    pg.click('.cards-tabs button:nth-child(2)')
    pg.keyboard.press('Control+m')
    pg.wait_for_timeout(400)
    # Start gomb (I0.0) megnyomása: kapcsoló be-ki
    pg.click('button.sw[data-io="%I0.0"]')
    pg.wait_for_timeout(300)
    pg.click('button.sw[data-io="%I0.0"]')
    pg.wait_for_timeout(3300)
    pg.screenshot(path=f'{out}/02_monitor_lad.png')
    # FBD nézet
    pg.click('.seg button:nth-child(2)')
    pg.wait_for_timeout(500)
    pg.screenshot(path=f'{out}/03_monitor_fbd.png')
    pg.click('.seg button:nth-child(1)')
    pg.wait_for_timeout(200)
    st = pg.evaluate('''() => { const S = window.TaltosStudio.S; return { state: S.sim.state, q: Array.from(S.sim.vm.mem[1].slice(0,1)), errs: S.compiled.errors.length } }''')
    print('állapot:', st)
    # Változótábla, eszközkonfig
    pg.click('text=Alapértelmezett változótábla')
    pg.wait_for_timeout(300)
    pg.screenshot(path=f'{out}/04_tags.png')
    pg.click('text=Eszközkonfiguráció')
    pg.wait_for_timeout(300)
    pg.screenshot(path=f'{out}/05_device.png')
    pg.click('text=Megfigyelőtábla_1')
    pg.wait_for_timeout(400)
    pg.screenshot(path=f'{out}/06_watch.png')
    b.close()
print('Konzolhibák:', errors if errors else 'nincs')
