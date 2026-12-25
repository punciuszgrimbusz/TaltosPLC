# A kommunikációs leírás (docs/Eszkozkommunikacio_kezikonyv.md) képei a „Fűtésvezérlő saját FB-vel” példából, szimulátorral.
# Futtatás: node tools/build.js && python3 tools/docshots_eszkozkomm.py [kimeneti_mappa]   (alap: docs/img/eszkozkomm)
import sys, os
from playwright.sync_api import sync_playwright

root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'docs', 'img', 'eszkozkomm')
os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1360, 'height': 1000}, device_scale_factor=1.5)
    pg.set_default_timeout(5000); pg.goto('file://' + os.path.join(root, 'dist', 'TaltosPLC.html')); pg.wait_for_timeout(400)
    pg.evaluate("() => TaltosStudio.loadProject(window.TPLC_EXAMPLES.find((x) => x.id === 'sajat-fb').make(), '')"); pg.wait_for_timeout(300)
    pg.locator('#tree .ti', has_text='Sajat_Futes [FB').click(); pg.wait_for_timeout(300)
    # a két struktúra lenyitva
    for name in ['Be', 'Ki']:
        pg.evaluate("(n) => { const tr = [...document.querySelectorAll('#editor .iface tr')].find((r) => [...r.querySelectorAll('input')].some((i) => i.value === n)); const t = tr && tr.querySelector('[data-tw]'); if (!t) throw new Error('nincs lenyitó: ' + n); t.click(); }", name); pg.wait_for_timeout(200)
    pg.locator('#editor .iface').first.screenshot(path=f'{out}/iface.png')
    nets = pg.locator('#editor .network'); a = nets.nth(2); a.scroll_into_view_if_needed(); pg.evaluate("() => document.querySelectorAll('#editor .network')[2].scrollIntoView({ block: 'start' })"); pg.wait_for_timeout(200)
    x, y = nets.nth(2).bounding_box(), nets.nth(4).bounding_box()
    pg.screenshot(path=f'{out}/fb.png', clip={'x': x['x'], 'y': x['y'], 'width': x['width'], 'height': y['y'] + y['height'] - x['y']})
    pg.click('#tree .ti:has-text("Main")'); pg.keyboard.press('Control+l'); pg.wait_for_timeout(500)
    if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri')
    pg.evaluate("() => { TaltosStudio.S.sim.vm.mem[0][0] |= 1; }"); pg.locator('.edbar .tb').click(); pg.wait_for_timeout(3500)
    pg.locator('#editor .network').nth(1).screenshot(path=f'{out}/hivas.png')
    b.close()
