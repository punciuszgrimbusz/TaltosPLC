# Az eszközblokk-kézikönyv (docs/Eszkozblokkok_kezikonyv.md) képei, szimulátorral.
# Futtatás: node tools/build.js && python3 tools/docshots_eszkozblokk.py [kimeneti_mappa]   (alap: docs/img/eszkozblokk)
import sys, os
from playwright.sync_api import sync_playwright

root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'docs', 'img', 'eszkozblokk')
os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1360, 'height': 860}, device_scale_factor=1.5)
    pg.set_default_timeout(5000); pg.goto('file://' + os.path.join(root, 'dist', 'TaltosPLC.html')); pg.wait_for_timeout(400)
    pg.evaluate("() => TaltosStudio.loadProject(window.TPLC_EXAMPLES.find((x) => x.id === 'eszkozblokkok').make(), '')"); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    box = pg.locator('#editor .network').nth(1); box.scroll_into_view_if_needed(); pg.wait_for_timeout(300)
    pg.locator('#editor .network').nth(1).locator('[data-op$="pin:LADDR"]').dblclick(); pg.wait_for_timeout(200)
    pg.fill('.op-editor', '')
    if not pg.locator('.op-suggest').count(): pg.keyboard.press('ArrowDown')
    pg.wait_for_timeout(200); pg.screenshot(path=f'{out}/laddr.png')
    # a kiürített láb ne maradjon így: újra a példa
    pg.keyboard.press('Escape'); pg.evaluate("() => TaltosStudio.loadProject(window.TPLC_EXAMPLES.find((x) => x.id === 'eszkozblokkok').make(), '')"); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    pg.evaluate("() => { const S = TaltosStudio.S; S.project.blocks[0].networks[1].root.items[0].pins.Enged = 'TRUE'; TaltosStudio.mutate(() => {}); }"); pg.keyboard.press('Control+l'); pg.wait_for_timeout(500)
    if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri')
    pg.locator('.edbar .tb').click(); pg.wait_for_timeout(3000)
    pg.locator('#editor .network').nth(1).screenshot(path=f'{out}/hivas.png')
    pg.locator('.edbar .tb').click()
    pg.evaluate("() => { const S = TaltosStudio.S; for (const k of ['sysF', 'libF']) S.treeOpen.add(S.project.id + ':' + k); TaltosStudio.renderAll(); }")
    pg.locator('#editor svg').get_by_text('SIMF_Futes', exact=True).dblclick(); pg.wait_for_timeout(300)
    pg.locator('#editor .network').nth(3).scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{out}/fb.png')
    b.close()
