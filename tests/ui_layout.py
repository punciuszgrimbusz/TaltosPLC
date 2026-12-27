# Átméretezhető panelek és kattintásra nyíló változólista a HMI-tervezőben (Studio 0.6.8)
# Futtatás: python3 tests/ui_layout.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate('''() => { const T = window.TPLC; const p = T.createProject();
      p.tags = [{ name: 'Start', type: 'Bool', addr: '%M10.0' }, { name: 'Szint', type: 'Int', addr: '%MW20' }];
      window.TaltosStudio.loadProject(p, 'h.taltos'); }''')
    pg.wait_for_timeout(300)
    W = lambda q: pg.locator(q).bounding_box()

    # --- panelek átméretezése
    def drag(sel, dx, dy):
        bb = W(sel); x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
        pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + dx / 2, y + dy / 2, steps=3); pg.mouse.move(x + dx, y + dy, steps=3); pg.mouse.up(); pg.wait_for_timeout(150)
    t0, c0, i0 = W('#tree')['width'], W('#cards')['width'], W('#insp')['height']
    drag('#split-tree', 120, 0); drag('#split-cards', -100, 0); drag('#split-insp', 0, -150)
    t1, c1, i1 = W('#tree')['width'], W('#cards')['width'], W('#insp')['height']
    ok(abs(t1 - t0 - 120) <= 3, 'projektnavigátor szélesebb: %d → %d' % (t0, t1))
    ok(abs(c1 - c0 - 100) <= 3, 'jobb oldali panel szélesebb: %d → %d' % (c0, c1))
    ok(abs(i1 - i0 - 150) <= 3, 'alsó panel magasabb: %d → %d' % (i0, i1))
    pg.screenshot(path=f'{out}/layout_01_resized.png')
    pg.reload(); pg.wait_for_timeout(400)
    ok(abs(W('#tree')['width'] - t1) <= 2 and abs(W('#insp')['height'] - i1) <= 2, 'a méret újratöltés után is megmarad')
    pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(300)
    drag('#split-tree', -2000, 0)
    ok(W('#tree')['width'] >= 139, 'van legkisebb szélesség: %d' % W('#tree')['width'])
    pg.dblclick('#split-tree'); pg.wait_for_timeout(150)
    ok(abs(W('#tree')['width'] - 230) <= 2, 'dupla kattintás: alapméret')

    # --- alacsony kijelző: a menüsor hosszú lenyíló menüje görgethető, a vége is elérhető
    pg.set_viewport_size({'width': 1366, 'height': 600})
    pg.click('.menu > button:has-text("PLC")'); pg.wait_for_timeout(150)
    d = W('.menu.open .drop'); last = pg.locator('.menu.open .drop button').last
    ok(d['y'] + d['height'] <= 600, 'a PLC menü belefér a kijelzőbe: alja %d' % (d['y'] + d['height']))
    lb = last.bounding_box(); ok(lb['y'] + lb['height'] > d['y'] + d['height'], 'görgetés előtt a vége nem látszik')
    pg.mouse.move(d['x'] + 60, d['y'] + 200); pg.mouse.wheel(0, 3000); pg.wait_for_timeout(300)
    lb = last.bounding_box(); ok(lb['y'] + lb['height'] <= d['y'] + d['height'], 'egérgörgővel az utolsó menüpont is látszik')
    pg.screenshot(path=f'{out}/layout_menu_scroll.png')
    pg.keyboard.press('Escape'); pg.set_viewport_size({'width': 1500, 'height': 1000}); pg.wait_for_timeout(150)

    # --- HMI: változólista kattintásra
    pg.evaluate('''() => { const T = window.TPLC; const p = T.createProject();
      p.tags = [{ name: 'Start', type: 'Bool', addr: '%M10.0' }, { name: 'Szint', type: 'Int', addr: '%MW20' }];
      window.TaltosStudio.loadProject(p, 'h.taltos'); }''')
    pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Új eszköz hozzáadása")'); pg.wait_for_timeout(300)
    pg.click('.cat-it[data-cat="webhmi"]'); pg.wait_for_timeout(200)
    pg.click('.modal .btn.pri:has-text("Hozzáadás")'); pg.wait_for_timeout(400)
    pg.locator('#tree .ti:has-text("Főképernyő")').click(); pg.wait_for_timeout(300)
    pg.locator('[data-hmitype="value"]').drag_to(pg.locator('.hmi-canvas'), target_position={'x': 200, 'y': 100}); pg.wait_for_timeout(300)
    pg.locator('.hmi-canvas .hmi-value').click(); pg.wait_for_timeout(200)
    pg.click('#hmi-tag'); pg.wait_for_timeout(200)
    ok(pg.locator('.op-suggest').count() == 1 and pg.locator('.op-suggest .sg-item:has-text("Szint")').count() == 1, 'kattintásra lenyílik a változólista')
    pg.screenshot(path=f'{out}/layout_02_hmi_dd.png')
    pg.click('.op-suggest .sg-item:has-text("Szint")'); pg.wait_for_timeout(300)
    ok(pg.evaluate('() => window.TaltosStudio.S.project.hmi.screens[0].objects[0].tag') == '"Szint"', 'kiválasztva: "Szint"')

    ok(not errors, 'nincs JS-hiba: %s' % errors)
    b.close()
print('ÖSSZESEN: %d hiba' % len(fails))
sys.exit(1 if fails else 0)
