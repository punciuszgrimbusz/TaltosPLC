# TIA-szerű szerkesztés tesztje: operandus-választó lista, doboz-bemenet elé logika (bal sín / megcsapolás),
# ág húzása két pont között és az ág végének áthelyezése, kényszerítés a szerkesztőből, 2s → T#2s, tizedesvessző.
# Futtatás: python3 tests/ui_tia.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
def center(loc):
    b = loc.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
def mdrag(pg, a, b):
    x0, y0 = center(a); x1, y1 = center(b)
    pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move(x0 + 8, y0 + 8, steps=3); pg.mouse.move(x1, y1, steps=8); pg.mouse.up(); pg.wait_for_timeout(350)
def info(pg): return pg.inner_text('#insp').replace('\n', ' ')

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(500); pg.keyboard.press('Escape')

    # --- 1. ág húzása két pont között (2. hálózat: Motor érintkező köré) ---
    N = '.network[data-net="1"]'
    root = pg.locator(f'{N} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    mdrag(pg, pg.locator(f'{N} [data-slot="{root}|0"]'), pg.locator(f'{N} [data-slot="{root}|1"]'))
    ok(pg.locator('.op-editor').count() == 1, 'ág húzása: új érintkező, szerkesztő nyitva')
    ok(pg.locator('.op-suggest .sg-item').count() > 0, 'operandus-választó lista megjelent')
    pg.keyboard.type('sta'); pg.wait_for_timeout(150)
    names = [x.inner_text() for x in pg.locator('.op-suggest .sg-name').all()]
    ok('"Start"' in names, 'a lista név szerint szűr ("sta" → "Start")')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok(pg.locator(f'{N} .par-hit').count() == 1, 'párhuzamos ág létrejött')
    pg.hover(N)
    mdrag(pg, pg.locator(f'{N} [data-bh$="|R"]').first, pg.locator(f'{N} [data-slot="{root}|2"]'))
    ok('Fordítás rendben' in info(pg), 'ág vége a TON utánra húzva, fordul')
    pg.mouse.move(5, 5); pg.locator(N).screenshot(path=f'{out}/tia_01_ag.png')

    # --- 2. SR doboz R1 bemenete elé logika ---
    pg.click('.drop-new'); pg.wait_for_timeout(200)
    n = pg.locator('.network').count() - 1
    N = f'.network[data-net="{n}"]'
    pg.locator('#cards .ci:has-text("Set/reset")').first.drag_to(pg.locator(f'{N} .empty-slot').first); pg.wait_for_timeout(300)
    pg.keyboard.type('Lampa'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pg.locator('.fav').first.drag_to(pg.locator(f'{N} [data-slot]').first, force=True); pg.wait_for_timeout(400)
    pg.keyboard.type('Start'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pg.locator('.fav').first.drag_to(pg.locator(f'{N} [data-slot]').nth(1), force=True); pg.wait_for_timeout(400)
    pg.keyboard.type('Motor'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pg.locator('.fav').nth(1).drag_to(pg.locator(f'{N} [data-pinslot$="|R1"]').first, force=True); pg.wait_for_timeout(400)
    ok(pg.locator('.op-editor').count() == 1, 'érintkező a doboz R1 bemenete elé, szerkesztő nyitva')
    pg.keyboard.type('Stop'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok('Fordítás rendben' in info(pg), 'SR + R1 logika (bal sínről) fordul')
    pg.mouse.move(5, 5); pg.locator(N).screenshot(path=f'{out}/tia_02_bemenet_sin.png')
    root = pg.locator(f'{N} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    pg.hover(N)
    mdrag(pg, pg.locator(f'{N} [data-bh^="tap|"]').first, pg.locator(f'{N} [data-slot="{root}|1"]'))
    ok('Fordítás rendben' in info(pg), 'bemenet forrása áthúzva a két érintkező közé, fordul')
    ok(pg.locator(f'{N} circle.dot').count() >= 1, 'csomópont-pötty a megcsapolásnál')

    # --- 3. letöltés, megfigyelés, kényszerítés a szerkesztőből ---
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(300)
    start = pg.locator(f'{N} .elem.contact').first
    start.click(button='right'); pg.wait_for_timeout(200)
    ok(pg.locator('.ctxmenu button:has-text("Kényszerítés 1-re")').count() == 1, 'jobb klikk: kényszerítés menü')
    pg.click('.ctxmenu button:has-text("Kényszerítés 1-re")'); pg.wait_for_timeout(500)
    ok(pg.locator(f'{N} .force-mark').count() >= 1, 'kényszerített bit piros F jellel')
    pg.mouse.move(5, 5); pg.wait_for_timeout(300)
    pg.locator(N).screenshot(path=f'{out}/tia_03_kenyszerites.png')
    start.click(button='right'); pg.wait_for_timeout(200)
    pg.click('.ctxmenu button:has-text("Kényszerítés megszüntetése")'); pg.wait_for_timeout(400)
    ok(pg.locator(f'{N} .force-mark').count() == 0, 'kényszerítés megszüntetve')
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(200)

    # --- 4. 2s → T#2s és tizedesvessző ---
    pt = pg.locator('.network[data-net="1"] [data-op$="|pin:PT"]').first
    pt.click(); pg.wait_for_timeout(200)
    pg.keyboard.press('Control+a'); pg.keyboard.type('1,5s'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok('T#1s500ms' in (pg.locator('.network[data-net="1"] [data-op$="|pin:PT"]').first.text_content() or ''), '„1,5s” → T#1s500ms')
    pg.click('button:text-is("FBD")'); pg.wait_for_timeout(400)
    pg.locator(N).screenshot(path=f'{out}/tia_04_fbd.png')
    ok('nem ábrázolható' not in pg.inner_text(N), 'FBD nézet: a bemenet-logika kapukkal rajzolódik')
    pg.click('button:text-is("LAD")'); pg.wait_for_timeout(200)
    b.close()

ok(not errors, 'nincs JS-hiba' + ('' if not errors else ': ' + '; '.join(errors[:3])))
print('\n' + ('MINDEN RENDBEN' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
